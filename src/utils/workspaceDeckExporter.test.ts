import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENTOPS_SLIDE_DECK,
  buildGoogleDocRequests,
  buildSlidesCreateRequests,
  DEFAULT_DECK_TITLE,
} from './workspaceDeckExporter';

test('AGENTOPS_SLIDE_DECK contains 10 complete slides covering all required LLMOps & AgentOps topics', () => {
  assert.equal(AGENTOPS_SLIDE_DECK.length, 10);
  const fullText = AGENTOPS_SLIDE_DECK.map((s) =>
    [s.title, s.subtitle ?? '', ...s.bullets, s.demoMapping, s.speakerNotes].join(' '),
  )
    .join('\n')
    .toLowerCase();

  for (const requiredConcept of [
    'model selection',
    'routing',
    'model gateway',
    'fallback',
    'lifecycle',
    'prompt',
    'quality gate',
    'canary',
    'rollback',
    'rate limit',
    'latency',
    'cost optimization',
    'n8n',
    'zapier',
  ]) {
    assert.ok(
      fullText.includes(requiredConcept),
      `Expected 10-slide deck to cover concept "${requiredConcept}"`,
    );
  }
});

test('buildSlidesCreateRequests creates 10 slides with explicit placeholder mappings and deletes initial blank slide', () => {
  const reqs = buildSlidesCreateRequests(AGENTOPS_SLIDE_DECK, 'blank_slide_0');
  // 10 slides * (createSlide + 2 insertText) + 1 deleteObject = 31 requests
  assert.equal(reqs.length, 31);

  const firstCreate = reqs[0].createSlide as Record<string, unknown>;
  assert.equal(firstCreate.objectId, 'kf_slide_1');
  assert.deepEqual(firstCreate.slideLayoutReference, { predefinedLayout: 'TITLE' });

  const secondCreate = reqs[3].createSlide as Record<string, unknown>;
  assert.equal(secondCreate.objectId, 'kf_slide_2');
  assert.deepEqual(secondCreate.slideLayoutReference, { predefinedLayout: 'TITLE_AND_BODY' });

  const lastDelete = reqs[reqs.length - 1].deleteObject as Record<string, unknown>;
  assert.equal(lastDelete.objectId, 'blank_slide_0');
});

test('buildGoogleDocRequests builds valid insertText and heading style requests starting at index 1', () => {
  const reqs = buildGoogleDocRequests(DEFAULT_DECK_TITLE, AGENTOPS_SLIDE_DECK);
  assert.ok(reqs.length >= 12);

  const insertReq = reqs[0].insertText as { location: { index: number }; text: string };
  assert.equal(insertReq.location.index, 1);
  assert.ok(insertReq.text.includes(DEFAULT_DECK_TITLE));
  assert.ok(insertReq.text.includes('Slide 10:'));

  const styleReqs = reqs.slice(1);
  for (const req of styleReqs) {
    const ps = req.updateParagraphStyle as {
      range: { startIndex: number; endIndex: number };
      paragraphStyle: { namedStyleType: string };
    };
    assert.ok(ps.range.startIndex >= 1);
    assert.ok(ps.range.endIndex > ps.range.startIndex);
    assert.ok(['TITLE', 'SUBTITLE', 'HEADING_1'].includes(ps.paragraphStyle.namedStyleType));
  }
});
