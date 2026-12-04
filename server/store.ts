import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import { INITIAL_STATE } from '../src/data/seedData.ts';
import type { AppStatePayload, JobNotification } from '../src/types/index.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

class AppStore {
  private state: AppStatePayload;
  private sseClients = new Set<Response>();

  constructor() {
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): AppStatePayload {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as AppStatePayload;
        if (parsed && Array.isArray(parsed.portals) && Array.isArray(parsed.jobs)) {
          return parsed;
        }
      }
    } catch {
      // Fallback cleanly to deterministic seed state
    }
    const fresh = structuredClone(INITIAL_STATE);
    this.saveToDisk(fresh);
    return fresh;
  }

  private saveToDisk(nextState: AppStatePayload): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(nextState, null, 2), 'utf-8');
      fs.renameSync(tmpPath, STORE_PATH);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  getState(): AppStatePayload {
    return this.state;
  }

  updateState(updater: (draft: AppStatePayload) => void): AppStatePayload {
    updater(this.state);
    this.saveToDisk(this.state);
    return this.state;
  }

  addSseClient(res: Response): void {
    this.sseClients.add(res);
  }

  removeSseClient(res: Response): void {
    this.sseClients.delete(res);
  }

  broadcastNotification(notification: JobNotification): void {
    const payload = `event: notification\ndata: ${JSON.stringify(notification)}\n\n`;
    for (const client of this.sseClients) {
      try {
        client.write(payload);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  broadcastScanUpdate(summary: unknown): void {
    const payload = `event: scan\ndata: ${JSON.stringify(summary)}\n\n`;
    for (const client of this.sseClients) {
      try {
        client.write(payload);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }
}

export const store = new AppStore();
