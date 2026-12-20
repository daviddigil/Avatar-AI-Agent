import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speechAudio, realtimeVoice, availableVideo } from '../src/liveavatar.js';

test('Realtime voice renders approved text into ordered 24kHz PCM and closes the connection', async () => {
  const events = [];
  let closed = false;
  const connect = (url, options) => {
    assert.match(url, /gpt-realtime-2\.1-mini/);
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    const socket = new EventEmitter();
    socket.send = raw => {
      const event = JSON.parse(raw); events.push(event);
      if (event.type === 'session.update') queueMicrotask(() => socket.emit('message', JSON.stringify({ type: 'session.updated' })));
      if (event.type === 'response.create') queueMicrotask(() => {
        socket.emit('message', JSON.stringify({ type: 'response.output_audio.delta', delta: Buffer.from([1,2]).toString('base64') }));
        socket.emit('message', JSON.stringify({ type: 'response.output_audio.delta', delta: Buffer.from([3,4]).toString('base64') }));
        socket.emit('message', JSON.stringify({ type: 'response.done', response: { status: 'completed' } }));
      });
    };
    socket.close = () => { closed = true; socket.emit('close'); };
    queueMicrotask(() => socket.emit('open'));
    return socket;
  };
  const pcm = await speechAudio({ OPENAI_API_KEY: 'test-key' }, 'We have 3 in stock.', 'onyx', connect);
  assert.deepEqual([...pcm], [1,2,3,4]);
  assert.equal(events[0].session.audio.output.format.rate, 24000);
  assert.equal(events[0].session.audio.output.voice, 'cedar');
  assert.equal(events[1].item.content[0].text, 'We have 3 in stock.');
  assert.equal(closed, true);
});

test('real video readiness requires an avatar ID outside sandbox mode', () => {
  const env = { OPENAI_API_KEY: 'openai', LIVEAVATAR_API_KEY: 'avatar' };
  assert.equal(availableVideo(env, 'ava'), true);
  assert.equal(availableVideo({ ...env, LIVEAVATAR_SANDBOX: 'false' }, 'ava'), false);
  assert.equal(availableVideo({ ...env, LIVEAVATAR_SANDBOX: 'false', LIVEAVATAR_AVA_ID: 'avatar-id' }, 'ava'), true);
  assert.equal(availableVideo({ ...env, LIVEAVATAR_SANDBOX: 'false', LIVEAVATAR_AVA_ID: 'avatar-id' }, 'maya'), false);
  assert.equal(realtimeVoice('nova'), 'marin');
});
