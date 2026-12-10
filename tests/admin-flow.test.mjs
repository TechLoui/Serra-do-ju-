import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeUploadedMedia,
  editorReview,
} from "../public/admin-editor-flow.mjs";
test("Novos uploads preservam o rascunho, a revisão original e a proteção contra alterações concorrentes", () => {
  const loaded = {
    revision: 3,
    photos: [{ id: "existing", alt: "Original", visible: true }],
    videos: [],
  };
  const draft = structuredClone(loaded);
  draft.photos[0].alt = "Minha alteração";
  const fresh = {
    revision: 4,
    photos: [
      { id: "existing", alt: "Alteração de outra pessoa", visible: false },
      { id: "new", alt: "Nova imagem", visible: false },
    ],
    videos: [{ id: "film", title: "Novo filme", visible: false }],
  };
  mergeUploadedMedia(draft, loaded, fresh);
  mergeUploadedMedia(draft, loaded, fresh);
  assert.equal(draft.revision, 3);
  assert.equal(loaded.revision, 3);
  assert.equal(draft.photos[0].alt, "Minha alteração");
  assert.equal(loaded.photos[0].alt, "Original");
  assert.equal(draft.photos.length, 2);
  assert.equal(draft.videos.length, 1);
  draft.photos[1].visible = true;
  assert.equal(loaded.photos[1].visible, false);
  assert.equal(fresh.photos[1].visible, false);
});
test("Revisão da galeria identifica alterações e escapa descrições antes de apresentar o rascunho", () => {
  const loaded = {
    photos: [{ id: "p", alt: "Foto", visible: true, order: 0 }],
    videos: [],
  };
  const draft = structuredClone(loaded);
  draft.photos[0].alt = "<img src=x onerror=alert(1)>";
  draft.photos[0].visible = false;
  const html = editorReview("gallery", draft, loaded);
  assert.match(html, /1 fotografia\(s\) com alterações/);
  assert.match(html, /0 publicadas · 1 ocultas/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img/);
});
