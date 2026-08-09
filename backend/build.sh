#!/usr/bin/env bash
# Render build script. Root Directory for this service must be `backend`,
# so every path here is relative to the backend/ directory.
set -o errexit

pip install -r requirements.txt

python manage.py collectstatic --no-input

# Render's free web-service tier has no separate pre-deploy/release-phase
# step, so the build step (which runs exactly once per deploy, before the
# new instance starts serving traffic) is the safe place to apply
# migrations for a single-instance service like this one.
python manage.py migrate --no-input
