// Reload resume (kit C21): on load, ask whether this person still has a job running from this page, and if so
// show its progress again instead of offering the button over it. Until the answer is in, `checking` is true and
// the page keeps its start button disabled, so a click cannot start a second job meanwhile.
import { useEffect, useRef, useState } from 'react';
import type { ResumePage, ResumeStarter } from '../../../../src/contracts';
import { call } from './api';

export function useResumeJob(page: ResumePage, onFound: (job: { jobId: string; startedBy: ResumeStarter }) => void): boolean {
  const [checking, setChecking] = useState(true);
  const found = useRef(onFound);
  useEffect(() => {
    found.current = onFound;
  });
  useEffect(() => {
    let live = true;
    call('resumeJob', { page }).then(
      (job) => {
        if (live && job) found.current(job);
      },
      // A failed lookup only means the page starts fresh; the job, if any, still finishes.
      (e: unknown) => console.error('StillTrue: resumeJob failed', e),
    ).finally(() => {
      if (live) setChecking(false);
    });
    return () => {
      live = false;
    };
  }, [page]);
  return checking;
}
