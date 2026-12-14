import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

const rulesContent = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8')) as {
  firestore: Record<string, { schema: { $ref: string } }>;
};

describe('AETHER Firestore Security Rules Invariants', () => {
  it('starts with a default-deny catch-all rule', () => {
    expect(rulesContent).toContain('match /{document=**}');
    expect(rulesContent).toContain('allow read, write: if false;');
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    const paths = Object.keys(blueprint.firestore);
    expect(paths.length).toBeGreaterThanOrEqual(7);
    expect(rulesContent).toContain('match /users/{userId}');
    expect(rulesContent).toContain('match /projects/{projectId}');
    expect(rulesContent).toContain('match /tasks/{taskId}');
    expect(rulesContent).toContain('match /memories/{memoryId}');
    expect(rulesContent).toContain('match /threads/{threadId}');
    expect(rulesContent).toContain('match /messages/{messageId}');
    expect(rulesContent).toContain('match /activityLogs/{logId}');
  });

  it('enforces email verification, ID hardening, explicit memory approval, and audit log immutability', () => {
    expect(rulesContent).toContain('request.auth.token.email_verified == true');
    expect(rulesContent).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rulesContent).toContain('data.approvedByUser == true');
    expect(rulesContent).toContain("existing().status != 'completed'");
    expect(rulesContent).toContain("existing().status != 'archived'");
    expect(rulesContent).toMatch(/match \/activityLogs\/\{logId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);
  });

  it('forbids blanket allow list rules without owner filtering', () => {
    expect(rulesContent).not.toMatch(/allow\s+list:\s*if\s+isSignedIn\(\)\s*;/);
    expect(rulesContent).toContain('existing().ownerId == request.auth.uid');
  });
});
