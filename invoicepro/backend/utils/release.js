function revision(value) {
  return typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value) ? value.toLowerCase() : null;
}

function releaseInfo(checked) {
  const serving = revision(process.env.RENDER_GIT_COMMIT);
  const tested = revision(checked);
  return {
    commit: serving?.slice(0, 12) ?? null,
    matches: serving && tested ? serving === tested : null
  };
}

module.exports = releaseInfo;
