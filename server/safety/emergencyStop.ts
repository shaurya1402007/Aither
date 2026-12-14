export interface ActiveRun {
  runId: string;
  label: string;
  startedAt: number;
  controller: AbortController;
}

export interface EmergencyStopSnapshot {
  halted: boolean;
  reason: string | null;
  haltedAt: string | null;
  activeRuns: number;
}

class EmergencyStopRegistry {
  private halted = false;
  private haltReason: string | null = null;
  private haltedAt: string | null = null;
  private runs = new Map<string, ActiveRun>();

  public isHalted(): boolean {
    return this.halted;
  }

  public getSnapshot(): EmergencyStopSnapshot {
    return {
      halted: this.halted,
      reason: this.haltReason,
      haltedAt: this.haltedAt,
      activeRuns: this.runs.size,
    };
  }

  public registerRun(runId: string, label: string): AbortController {
    if (this.halted) {
      throw new Error('AETHER Emergency Stop is active. Resume operations before starting new runs.');
    }
    const controller = new AbortController();
    this.runs.set(runId, {
      runId,
      label,
      startedAt: Date.now(),
      controller,
    });
    return controller;
  }

  public completeRun(runId: string): void {
    this.runs.delete(runId);
  }

  public triggerHalt(reason: string): { haltedRuns: number; haltedAt: string } {
    const cleanReason = reason.trim().slice(0, 240) || 'Operator triggered Emergency Stop.';
    this.halted = true;
    this.haltReason = cleanReason;
    this.haltedAt = new Date().toISOString();

    let haltedRuns = 0;
    for (const run of this.runs.values()) {
      if (!run.controller.signal.aborted) {
        run.controller.abort(new Error(cleanReason));
        haltedRuns += 1;
      }
    }
    this.runs.clear();

    return { haltedRuns, haltedAt: this.haltedAt };
  }

  public resume(): EmergencyStopSnapshot {
    this.halted = false;
    this.haltReason = null;
    this.haltedAt = null;
    return this.getSnapshot();
  }
}

export const emergencyStop = new EmergencyStopRegistry();
