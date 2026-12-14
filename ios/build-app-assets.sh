#!/bin/bash
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ -z "${NODE_BINARY:-}" ]]; then
    if ! command -v node >/dev/null && [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
        set +u
        source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
        nvm use --silent default >/dev/null
        set -u
    fi
    NODE_BINARY="$(command -v node || true)"
fi
if [[ ! -x "$NODE_BINARY" ]]; then
    echo "error: Node.js is required to bundle the Tubitle interface. Set NODE_BINARY in Xcode to its absolute path."
    exit 1
fi

"$NODE_BINARY" "$SRCROOT/build-web-assets.mjs" "${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}/MobileAssets" --embedded
