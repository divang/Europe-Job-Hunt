import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8')) as {
  entities: Record<string, { required?: string[]; properties: Record<string, { maxLength?: number }> }>;
  firestore: Record<string, unknown>;
};

test('firestore.rules enforces default-deny catch-all first and verified owner identity', () => {
  assert.ok(rulesText.includes("rules_version = '2';"));
  const defaultDenyIdx = rulesText.indexOf('match /{document=**}');
  const usersIdx = rulesText.indexOf('match /users/{userId}');
  assert.ok(defaultDenyIdx > 0 && defaultDenyIdx < usersIdx, 'Default deny catch-all must appear first');
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesText.includes('allow list: if false;'), 'Top-level /users list must be denied');
});

test('firestore.rules secures every collection in firebase-blueprint.json with Master Gate and strict schema', () => {
  assert.ok(blueprint.firestore['/users/{userId}']);
  assert.ok(blueprint.firestore['/users/{userId}/cvProfiles/{profileId}']);

  assert.ok(rulesText.includes('match /users/{userId}'));
  assert.ok(rulesText.includes('match /cvProfiles/{profileId}'));
  assert.ok(rulesText.includes('hasParentUserAccount(userId)'), 'Master Gate parent check required');
  assert.ok(rulesText.includes('resource.data.ownerId == request.auth.uid'), 'Secure list query required');
  assert.ok(rulesText.includes('isValidUserAccount(incoming(), userId)'));
  assert.ok(rulesText.includes('isValidCvProfile(incoming(), userId)'));
});

test('firestore.rules enforces Dirty Dozen anti-tampering gates: key allowlists, timestamps, IDs, and size limits', () => {
  // Path ID poisoning guard
  assert.ok(rulesText.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"));
  // Temporal integrity
  assert.ok(rulesText.includes('incoming().createdAt == request.time'));
  assert.ok(rulesText.includes('incoming().updatedAt == request.time'));
  assert.ok(rulesText.includes('incoming().createdAt == existing().createdAt'));
  // Ownership immutability
  assert.ok(rulesText.includes('incoming().ownerId == existing().ownerId'));
  // Anti-shadow-field key checks on update
  assert.ok(rulesText.includes('incoming().diff(existing()).affectedKeys().hasOnly('));
  // Blueprint maxLength synchronization
  const cvProps = blueprint.entities.CvProfile.properties;
  assert.ok(rulesText.includes(`data.fullName.size() <= ${cvProps.fullName.maxLength}`));
  assert.ok(rulesText.includes(`data.masterResume.size() <= ${cvProps.masterResume.maxLength}`));
  assert.ok(rulesText.includes(`data.email.size() <= ${cvProps.email.maxLength}`));
});
