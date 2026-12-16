import {Observable, OperatorFunction, Subscription} from 'rxjs';

/** One request in flight and one trailing request. Never cancel an HTTP read just to start its twin. */
export const coalesceLatestMap = <T, R>(project: (value: T) => Observable<R>): OperatorFunction<T, R> => source => new Observable<R>(observer => {
  const subscriptions = new Subscription();
  let running = false;
  let queued = false;
  let latest: T;
  let completed = false;
  const run = (value: T) => {
    running = true;
    subscriptions.add(project(value).subscribe({
      next: result => observer.next(result),
      error: error => observer.error(error),
      complete: () => {
        running = false;
        if (queued) { queued = false; run(latest); }
        else if (completed) observer.complete();
      },
    }));
  };
  subscriptions.add(source.subscribe({
    next: value => { if (running) { latest = value; queued = true; } else run(value); },
    error: error => observer.error(error),
    complete: () => { completed = true; if (!running) observer.complete(); },
  }));
  return subscriptions;
});
