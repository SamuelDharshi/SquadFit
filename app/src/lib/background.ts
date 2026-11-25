import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

const TASK = 'squadfit-activity-sync';

TaskManager.defineTask(TASK, async () => {
  try {
    // Loaded lazily so defining the task does not pull in Supabase at startup.
    const { syncActivity } = require('./health') as typeof import('./health');
    await syncActivity();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Asks Android to run the sync roughly every 3 hours. Timing is not guaranteed. */
export async function registerBackgroundSync() {
  await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 180 });
}
