/** Prepara a próxima cena perto do fim; só troca após um quadro decodificado. */
export function createHeroPlayer({
  layers,
  scenes,
  canRun,
  onFrame = () => {},
  onState = () => {},
  onUnavailable = () => {},
  schedule = setTimeout,
}) {
  let active = layers[0],
    index = 0,
    prepared = -1,
    changing = false,
    generation = 0,
    disposed = false;
  const failed = new Set();
  const orient = (layer) => {
    if (layer.videoWidth > 0 && layer.videoHeight > layer.videoWidth)
      layer.classList.add("is-portrait");
    else layer.classList.remove("is-portrait");
  };
  const source = (layer) => layer.getAttribute("src");
  const buffered = (layer) => {
    if (
      layer.readyState < 3 ||
      !Number.isFinite(layer.duration) ||
      !layer.buffered.length
    )
      return false;
    for (let i = 0; i < layer.buffered.length; i++)
      if (
        layer.buffered.start(i) < 0.12 &&
        layer.buffered.end(i) >= Math.min(1.25, layer.duration - 0.12)
      )
        return true;
    return false;
  };
  function load(layer, i) {
    layer.muted = layer.defaultMuted = true;
    layer.loop = false;
    layer.preload = "auto";
    layer.dataset.scene = String(i);
    if(scenes[i].mirrorDesktop)layer.classList.add('is-mirrored');else layer.classList.remove('is-mirrored');
    if (source(layer) !== scenes[i].src) {
      layer.classList.remove("is-portrait");
      layer.src = scenes[i].src;
      layer.load();
    } else orient(layer);
  }
  function decodedFrame(layer) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        resolve(value);
      };
      if (layer.requestVideoFrameCallback)
        layer.requestVideoFrameCallback(() => finish(true));
      else schedule(() => finish(true), 70);
      schedule(() => finish(false), 1800);
    });
  }
  async function signalFrame(layer) {
    const token = generation,
      decoded = await decodedFrame(layer);
    if (
      decoded &&
      !disposed &&
      token === generation &&
      layer === active &&
      !layer.paused &&
      canRun()
    )
      onFrame(layer);
  }
  function prepare() {
    if (disposed || !canRun() || prepared !== -1 || changing) return;
    let next = (index + 1) % scenes.length;
    while (failed.has(next) && next !== index)
      next = (next + 1) % scenes.length;
    if (next === index) return;
    prepared = next;
    const standby = layers.find((layer) => layer !== active);
    standby.pause();
    load(standby, next);
  }
  async function advance() {
    const next = layers.find((layer) => layer !== active),
      old = active,
      token = generation;
    if (disposed || changing || prepared < 0 || !buffered(next) || !canRun())
      return false;
    changing = true;
    try {
      await next.play();
      if (!(await decodedFrame(next))) {
        next.pause();
        return false;
      }
      if (disposed || token !== generation || !canRun()) {
        next.pause();
        return false;
      }
      active = next;
      index = prepared;
      next.classList.add("is-active");
      old.classList.remove("is-active");
      old.pause();
      onFrame(next);
      onState(active);
      schedule(() => {
        if (disposed) return;
        if (old !== active) {
          old.removeAttribute("src");
          old.load();
        }
        prepared = -1;
        changing = false;
      }, 350);
      return true;
    } catch {
      next.pause();
      return false;
    } finally {
      if (active === old) changing = false;
    }
  }
  async function sync() {
    if (disposed) return;
    if (!canRun()) {
      generation++;
      layers.forEach((layer) => layer.pause());
      const standby=layers.find(layer=>layer!==active);
      if(source(standby)){standby.removeAttribute('src');standby.preload='none';standby.load();prepared=-1;}
      onState(active);
      return;
    }
    if (!source(active)) load(active, index);
    try {
      await active.play();
      signalFrame(active);
    } catch {
      onUnavailable();
    }
    onState(active);
  }
  for (const layer of layers) {
    layer.addEventListener("loadedmetadata", () => orient(layer));
    // O autoplay do HTML serve apenas à primeira carga; a camada de espera nunca toca sozinha.
    layer.removeAttribute("autoplay");
    layer.autoplay = false;
    layer.addEventListener("playing", () => {
      if (layer === active) {
        signalFrame(layer);
        onState(active);
      }
    });
    layer.addEventListener("pause", () => {
      if (layer === active) onState(active);
    });
    layer.addEventListener("timeupdate", () => {
      if (layer !== active || !canRun()) return;
      if (Number.isFinite(layer.duration)&&layer.currentTime>=Math.max(1,layer.duration-4)) prepare();
      if (layer.currentTime >= layer.duration - 0.12) advance();
    });
    layer.addEventListener("waiting", () => {
      if (layer === active && canRun()) advance();
    });
    for (const event of ["canplay", "canplaythrough", "progress"]) layer.addEventListener(event, () => {
      if (layer !== active && (active.ended || failed.has(index))) advance();
    });
    layer.addEventListener("ended", () => { if(layer===active&&canRun()){prepare();advance();} });
    layer.addEventListener("error", () => {
      failed.add(+layer.dataset.scene);
      if (layer === active) {
        prepare();
        advance().then((switched) => {
          if (!switched) onUnavailable();
        });
      } else {
        prepared = -1;
        prepare();
      }
    });
  }
  if (source(active)) load(active, 0);
  active.classList.add("is-active");
  return {
    sync,
    advance,
    prepare,
    get active() {
      return active;
    },
    get state() {
      return { index, prepared, changing };
    },
    destroy() {
      disposed = true;
      generation++;
      layers.forEach((layer) => layer.pause());
    },
  };
}
