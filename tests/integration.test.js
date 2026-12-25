import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient } from 'socket.io-client';

const hasDb = Boolean(process.env.DATABASE_URL);

test(
  'Full HTTP + Socket.IO + PostgreSQL integration suite (skip if DATABASE_URL unset)',
  { skip: !hasDb ? 'DATABASE_URL not set in environment — skipping live PostgreSQL integration test' : false },
  async (t) => {
    const { initDatabase } = await import('../src/db/schema.js');
    const { closePool } = await import('../src/db/pool.js');
    const { createApp } = await import('../src/app.js');
    const { registerSocketHandlers } = await import('../src/sockets/socketHandler.js');
    const { simulatorService } = await import('../src/services/simulatorService.js');

    await initDatabase();

    const app = createApp();
    const server = http.createServer(app);
    const io = new SocketIOServer(server, { cors: { origin: true } });
    app.set('io', io);
    registerSocketHandlers(io);
    simulatorService.attachIo(io);
    await simulatorService.loadStateFromDb();

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    t.after(async () => {
      simulatorService.stop();
      await new Promise((resolve) => io.close(resolve));
      await new Promise((resolve) => server.close(resolve));
      await closePool();
    });

    await t.test('health check and demo match seeded', async () => {
      const h = await request(app).get('/api/health');
      assert.equal(h.status, 200);
      assert.equal(h.body.database.ok, true);

      const m = await request(app).get('/api/matches/demo');
      assert.equal(m.status, 200);
      assert.equal(m.body.match.id, 'demo');
    });

    await t.test('auth register, login, profile, and duplicate rejection', async () => {
      const suffix = Date.now();
      const email = `judge_${suffix}@example.com`;
      const username = `judge_${String(suffix).slice(-6)}`;

      const reg = await request(app).post('/api/auth/register').send({
        username,
        email,
        password: 'TestPassword123',
        displayName: 'Test Judge',
      });
      assert.equal(reg.status, 201);
      assert.ok(reg.body.token);

      const dup = await request(app).post('/api/auth/register').send({
        username,
        email,
        password: 'TestPassword123',
      });
      assert.equal(dup.status, 409);

      const me = await request(app)
        .get('/api/profile')
        .set('Authorization', `Bearer ${reg.body.token}`);
      assert.equal(me.status, 200);
      assert.equal(me.body.user.username, username);

      // Prediction creation + duplicate check
      const pred1 = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({ predictedWinner: 'SLR', predictedTotalBand: '75_TO_95' });
      assert.equal(pred1.status, 201);

      const predDup = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({ predictedWinner: 'MTK' });
      assert.equal(predDup.status, 409);

      // Chat persistence + moderation block
      const chatOk = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({ message: 'Exciting match!' });
      assert.equal(chatOk.status, 201);

      const chatBlock = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({ message: 'Visit https://spam.example.com now' });
      assert.equal(chatBlock.status, 422);
    });

    await t.test('multi-client Socket.IO broadcast & disconnect missed-ball recovery', async () => {
      const c1 = ioClient(baseUrl, { transports: ['websocket'] });
      const c2 = ioClient(baseUrl, { transports: ['websocket'] });

      await Promise.all([
        new Promise((res) => c1.once('connect', res)),
        new Promise((res) => c2.once('connect', res)),
      ]);

      await Promise.all([
        new Promise((res) => c1.emit('match:join', { matchId: 'demo' }, res)),
        new Promise((res) => c2.emit('match:join', { matchId: 'demo' }, res)),
      ]);

      const receivedC1 = [];
      const receivedC2 = [];
      c1.on('ball:new', (p) => receivedC1.push(p.ball.seq));
      c2.on('ball:new', (p) => receivedC2.push(p.ball.seq));

      await simulatorService.tick();
      await new Promise((res) => setTimeout(res, 120));

      assert.equal(receivedC1.length, 1);
      assert.equal(receivedC2.length, 1);
      assert.equal(receivedC1[0], receivedC2[0]);

      const lastSeqSeenByC2 = receivedC2[0];
      c2.disconnect();

      // Emit 3 balls while c2 is disconnected
      await simulatorService.tick();
      await simulatorService.tick();
      await simulatorService.tick();
      await new Promise((res) => setTimeout(res, 120));

      // Reconnect c2 and recover missed balls strictly in order
      c2.connect();
      await new Promise((res) => c2.once('connect', res));

      const missedPayload = await new Promise((resolve) => {
        c2.once('ball:missed', resolve);
        c2.emit('match:join', { matchId: 'demo', lastSeq: lastSeqSeenByC2 });
      });

      assert.equal(missedPayload.balls.length, 3);
      assert.equal(missedPayload.balls[0].seq, lastSeqSeenByC2 + 1);
      assert.equal(missedPayload.balls[1].seq, lastSeqSeenByC2 + 2);
      assert.equal(missedPayload.balls[2].seq, lastSeqSeenByC2 + 3);

      c1.close();
      c2.close();
    });
  }
);
