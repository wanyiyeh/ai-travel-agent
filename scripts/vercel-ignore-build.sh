#!/bin/sh
# Vercel's Ignored Build Step (vercel.json ignoreCommand): exit 0 skips the
# build, exit 1 builds. Skips only when every change since this branch's
# last successful deployment is documentation, to save Functions Storage
# (#439). Anything uncertain builds.
#
# Compares against VERCEL_GIT_PREVIOUS_SHA rather than HEAD^: a push of
# several commits deploys only the newest, so the commits before it count too.

if [ -z "$VERCEL_GIT_PREVIOUS_SHA" ]; then
  echo "No previous deployment on this branch: building."
  exit 1
fi

if ! git cat-file -e "$VERCEL_GIT_PREVIOUS_SHA^{commit}" 2>/dev/null; then
  echo "Previous deployment's commit is not in the clone: building."
  exit 1
fi

if git diff --quiet "$VERCEL_GIT_PREVIOUS_SHA" HEAD -- . \
  ':(exclude)docs/' \
  ':(exclude)*.md' \
  ':(exclude).claude/' \
  ':(exclude).github/'; then
  echo "Only documentation changed since $VERCEL_GIT_PREVIOUS_SHA: skipping."
  exit 0
fi

echo "Code changed since $VERCEL_GIT_PREVIOUS_SHA: building."
exit 1
