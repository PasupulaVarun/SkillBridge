#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/backend"
python3 -m pip install -r requirements.txt
exec python3 -m uvicorn main:app --reload
