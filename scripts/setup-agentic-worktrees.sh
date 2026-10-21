#!/usr/bin/env bash
set -euo pipefail

# OpusPay NextGen - Agentic Worktree Setup Script
# Initializes git repository and creates isolated git worktrees for parallel agent development.

echo "=========================================================="
echo "🚀 Initializing OpusPay Agentic Worktrees Setup..."
echo "=========================================================="

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# 1. Ensure git is initialized
if [ ! -d ".git" ]; then
    echo "📦 Initializing git repository on branch 'main'..."
    git init -b main
fi

# 2. Setup .gitignore
if [ ! -f ".gitignore" ]; then
    echo "📄 Creating .gitignore..."
    cat << 'EOF' > .gitignore
# Dependencies & build
node_modules/
dist/
build/
coverage/

# Worktrees directory (isolated agent working trees)
.worktrees/

# Environment & credentials
.env
.env.*.local
*.pem
*.key

# OS & IDE
.DS_Store
Thumbs.db
.idea/
.vscode/
*.swp
EOF
fi

# 3. Create initial commit on main if needed
if ! git rev-parse HEAD >/dev/null 2>&1; then
    echo "📌 Creating initial commit on 'main'..."
    git add .
    git commit -m "chore: initial commit with specifications, agentic skills, rules, and worktree task trees"
fi

# 4. Define Worktree Matrix
WORKTREES_DIR="$ROOT_DIR/.worktrees"
mkdir -p "$WORKTREES_DIR"

declare -a PHASES=(
    "p1-foundation:feat/phase-1-foundation"
    "p2-core-processing:feat/phase-2-core-processing"
    "p3-web-webhooks:feat/phase-3-web-and-webhooks"
    "p4-tokens-refunds:feat/phase-4-tokens-and-refunds"
    "p5-hardening:feat/phase-5-hardening"
)

echo ""
echo "🌿 Provisioning Git Worktrees in .worktrees/:"
echo "----------------------------------------------------------"

for item in "${PHASES[@]}"; do
    DIR_NAME="${item%%:*}"
    BRANCH_NAME="${item##*:}"
    TARGET_PATH="$WORKTREES_DIR/$DIR_NAME"

    # Create branch if it doesn't exist
    if ! git show-ref --verify --quiet "refs/heads/$BRANCH_NAME"; then
        echo "Creating branch '$BRANCH_NAME'..."
        git branch "$BRANCH_NAME" main
    fi

    # Check if worktree directory already exists
    if [ -d "$TARGET_PATH" ]; then
        echo "✅ Worktree already exists: $TARGET_PATH ($BRANCH_NAME)"
    else
        echo "🌱 Creating worktree at: $TARGET_PATH for branch '$BRANCH_NAME'..."
        git worktree add "$TARGET_PATH" "$BRANCH_NAME"
    fi
done

echo ""
echo "=========================================================="
echo "🎉 Agentic Worktree Setup Complete!"
echo "=========================================================="
echo ""
echo "Active Worktrees:"
git worktree list
echo ""
echo "You can now assign autonomous subagents or developers to each worktree independently:"
echo "  1. .worktrees/p1-foundation    -> Phase 1: Foundation & Hexagonal Setup"
echo "  2. .worktrees/p2-core-processing-> Phase 2: Core Processing & Terminal Payments"
echo "  3. .worktrees/p3-web-webhooks  -> Phase 3: Web Pay & Webhook Pipeline"
echo "  4. .worktrees/p4-tokens-refunds-> Phase 4: Tokenization & Refunds"
echo "  5. .worktrees/p5-hardening     -> Phase 5: Production Hardening & Observability"
echo "=========================================================="
