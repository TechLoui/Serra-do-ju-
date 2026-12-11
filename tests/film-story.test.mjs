import test from 'node:test';
import assert from 'node:assert/strict';
import {filmFocusAtProgress,filmSlots} from '../public/film-story.mjs';

test('Destaque acompanha ida e volta na mesma posição de rolagem',()=>{
 const scrollPositions=[-.2,0,.2,.4,.7,1,1.2,.7,.4,.2,0];
 assert.deepEqual(scrollPositions.map(p=>filmFocusAtProgress(p,3)),[0,0,0,1,2,2,2,2,1,0,0]);
 for(const active of [0,1,2]){
  const slots=filmSlots(active,3);
  assert.equal(slots[active],'main');
  assert.deepEqual([...slots].sort(),['main','next','previous']);
 }
});

test('Ocultar filmes no catálogo não deixa destaque em um item inexistente',()=>{
 assert.equal(filmFocusAtProgress(1,2),1);
 assert.deepEqual(filmSlots(1,2),['next','main']);
 assert.equal(filmFocusAtProgress(1,1),0);
 assert.deepEqual(filmSlots(0,1),['main']);
 assert.equal(filmFocusAtProgress(1,0),0);
 assert.deepEqual(filmSlots(0,0),[]);
});
