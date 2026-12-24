/**
 * Runs jobs one after another. For a file's saves and its reads: Windows
 * refuses to replace a file while it is being read. A job must not start
 * another one of the same line and wait for it.
 */
const oneAtATime = () => {
  let last = Promise.resolve();
  return (job) => {
    const run = last.then(job);
    last = run.catch(() => {});
    return run;
  };
};

module.exports = oneAtATime;
