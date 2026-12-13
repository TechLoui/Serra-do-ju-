import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { createHeroPlayer } from "../public/hero-player.mjs";
import { heroScenes } from "../public/hero-scenes.mjs";
import { videoSources } from "../scripts/video-sources.mjs";
import { mergeSection, sectionDefault } from "../server/cms.mjs";
class Video extends EventTarget {
  attrs = {};
  dataset = {};
  paused = true;
  readyState = 4;
  duration = 4;
  currentTime = 0;
  end = 4;
  loads = 0;
  plays = 0;
  frames = [];
  classList = {
    values: new Set(),
    add: (name) => this.classList.values.add(name),
    remove: (name) => this.classList.values.delete(name),
  };
  buffered = { length: 1, start: () => 0, end: () => this.end };
  getAttribute(key) {
    return this.attrs[key] ?? null;
  }
  removeAttribute(key) {
    delete this.attrs[key];
  }
  set src(value) {
    this.attrs.src = value;
  }
  get src() {
    return this.attrs.src;
  }
  load() {
    this.loads++;
  }
  async play() {
    this.paused = false;
    this.plays++;
    this.dispatchEvent(new Event("playing"));
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
  requestVideoFrameCallback(fn) {
    this.frames.push(fn);
  }
  frame() {
    this.frames
      .splice(0)
      .forEach((fn) => fn(0, { mediaTime: this.currentTime }));
  }
}
function setup() {
  const layers = [new Video(), new Video()],
    timers = [];
  let run = true,
    visibleFrames = 0;
  const player = createHeroPlayer({
    layers,
    scenes: [{ src: "/one.mp4" }, { src: "/two.mp4" }, { src: "/three.mp4" }],
    canRun: () => run,
    onFrame: () => visibleFrames++,
    schedule: (fn, ms) => timers.push({ fn, ms }),
  });
  return {
    layers,
    player,
    timers,
    setRun: (value) => (run = value),
    get frames() {
      return visibleFrames;
    },
  };
}
test("Primeira cena começa em zero com preload auto, sem busca ao meio do arquivo", async () => {
  const f = setup();
  await f.player.sync();
  assert.equal(f.layers[0].currentTime, 0);
  assert.equal(f.layers[0].preload, "auto");
  assert.equal(f.layers[0].loads, 1);
  assert.equal(f.layers[0].loop, false);
  assert.equal(f.frames, 0);
  f.layers[0].frame();
  await Promise.resolve();
  assert.ok(f.frames > 0);
});
test("A troca não exige baixar o vídeo inteiro e aguarda um pequeno trecho utilizável", async () => {
  const f = setup();
  await f.player.sync();
  f.player.prepare();
  const next = f.layers[1];
  next.end = 1;
  assert.equal(await f.player.advance(), false);
  assert.equal(f.player.active, f.layers[0]);
  assert.equal(f.layers[0].paused, false);
  assert.equal(next.paused, true);
  f.player.prepare();
  assert.equal(next.loads, 1);
  assert.equal(next.preload, "auto");
  assert.equal(next.autoplay, false);
  next.end = 1.5;
  const transition=f.player.advance();await Promise.resolve();next.frame();
  assert.equal(await transition,true);
});

test("O fim da cena continua pela próxima assim que o buffer está pronto",async()=>{
 const f=setup();await f.player.sync();f.player.prepare();const old=f.player.active,next=f.layers[1];next.readyState=1;old.ended=true;old.dispatchEvent(new Event('ended'));await Promise.resolve();assert.equal(f.player.active,old);
 next.readyState=3;next.end=1.5;next.dispatchEvent(new Event('canplay'));await Promise.resolve();next.frame();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.player.active,next);assert.equal(old.paused,true);
});
test("Troca aguarda quadro decodificado e pausa a camada anterior antes de liberar o arquivo", async () => {
  const f = setup();
  await f.player.sync();
  f.player.prepare();
  const transition = f.player.advance();
  await Promise.resolve();
  assert.equal(f.player.active, f.layers[0]);
  f.layers[1].frame();
  assert.equal(await transition, true);
  assert.equal(f.player.active, f.layers[1]);
  assert.equal(f.layers[0].paused, true);
  assert.equal(f.layers[1].paused, false);
  f.timers.find((timer) => timer.ms === 350).fn();
  assert.equal(f.player.state.prepared, -1);
});
test("Abrir modal ou sair da aba invalida uma troca em andamento; retomar não faz novo seek", async () => {
  const f = setup();
  await f.player.sync();
  f.layers[0].currentTime = 2;
  f.player.prepare();
  const transition = f.player.advance();
  await Promise.resolve();
  f.setRun(false);
  await f.player.sync();
  f.layers[1].frame();
  assert.equal(await transition, false);
  assert.equal(f.player.active, f.layers[0]);
  assert.ok(f.layers.every((layer) => layer.paused));
  f.setRun(true);
  await f.player.sync();
  assert.equal(f.layers[0].currentTime, 2);
  assert.equal(f.layers[0].loads, 1);
});
test("Vídeo desativado não inicia carregamento por JavaScript", async () => {
  const f = setup();
  f.setRun(false);
  await f.player.sync();
  assert.ok(f.layers.every((layer) => !layer.src));
  assert.ok(f.layers.every((layer) => layer.plays === 0));
});

test("A orientação acompanha os metadados de cada cena, inclusive quando a camada é reutilizada", async () => {
  const f = setup();
  await f.player.sync();
  const first = f.layers[0], next = f.layers[1];
  first.videoWidth = 1080;
  first.videoHeight = 1920;
  first.dispatchEvent(new Event("loadedmetadata"));
  assert.ok(first.classList.values.has("is-portrait"));
  f.player.prepare();
  next.videoWidth = 1920;
  next.videoHeight = 1080;
  next.dispatchEvent(new Event("loadedmetadata"));
  assert.equal(next.classList.values.has("is-portrait"), false);
  const transition = f.player.advance();
  await Promise.resolve();
  next.frame();
  await transition;
  f.timers.find(timer => timer.ms === 350).fn();
  f.player.prepare();
  assert.equal(first.classList.values.has("is-portrait"), false);
  first.videoWidth = 1920;
  first.videoHeight = 1080;
  first.dispatchEvent(new Event("loadedmetadata"));
  assert.equal(first.classList.values.has("is-portrait"), false);
});
test("Sem quadro decodificado da próxima cena, a atual continua reproduzindo", async () => {
  const f = setup();
  await f.player.sync();
  f.player.prepare();
  const transition = f.player.advance();
  await Promise.resolve();
  f.timers
    .filter((timer) => timer.ms === 1800)
    .at(-1)
    .fn();
  assert.equal(await transition, false);
  assert.equal(f.player.active, f.layers[0]);
  assert.equal(f.layers[0].paused, false);
  assert.equal(f.layers[1].paused, true);
});
test("Nove originais e capas existem; IDs publicados são preservados ao ampliar o acervo", async () => {
  const films = JSON.parse(
    await readFile(new URL("../public/videos.json", import.meta.url), "utf8"),
  );
  assert.equal(films.length, 9);
  assert.equal(videoSources.length, 9);
  for (const film of films) {
    assert.ok(
      (await stat(new URL("../public" + film.src, import.meta.url))).size > 0,
    );
    assert.ok(
      (await stat(new URL("../public" + film.poster, import.meta.url))).size >
        0,
    );
  }
  const saved = sectionDefault("gallery");
  saved.videos = saved.videos.slice(0, 6);
  saved.videos[0].visible = false;
  saved.revision = 4;
  const merged = mergeSection("gallery", saved);
  assert.equal(merged.videos.length, 9);
  assert.equal(merged.videos[0].visible, false);
  assert.equal(merged.revision, 4);
  assert.equal(merged.videos[6].id, "video-7");
  assert.equal(films[0].title, "Café da manhã");
  assert.equal(films[5].title, "Pôr do sol na piscina");
  assert.equal(heroScenes.length,10);
  assert.equal(heroScenes[0].originalVideo,'video-6');
  assert.equal(heroScenes[1].originalVideo,'video-6');
  assert.ok(heroScenes[0].src.includes('hero-pool-'));
  assert.ok(heroScenes[1].src.includes('hero-sunset-'));
  assert.equal(new Set(heroScenes.map(s=>s.src)).size,heroScenes.length);
  assert.deepEqual(new Set(heroScenes.map(s=>s.originalSrc)),new Set(films.map(f=>f.src)));
});

test('Pré-carregamento não disputa banda no começo e é cancelado quando a hero deixa de estar ativa',async()=>{
 const f=setup();await f.player.sync();const active=f.layers[0],next=f.layers[1];active.duration=20;
 for(const time of [.7,5,15]){active.currentTime=time;active.dispatchEvent(new Event('timeupdate'));assert.equal(next.loads,0);}
 active.currentTime=16;active.dispatchEvent(new Event('timeupdate'));assert.equal(next.loads,1);assert.equal(f.player.state.prepared,1);
 f.setRun(false);await f.player.sync();assert.equal(next.src,undefined);assert.equal(f.player.state.prepared,-1);assert.equal(active.src,'/one.mp4');
});
