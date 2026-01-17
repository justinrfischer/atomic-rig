Steps to create GitHub Issues and Project board for RoboMill Phase 1

1) Install GitHub CLI (gh)
   - Download: https://cli.github.com/
   - Verify: `gh --version`

2) Authenticate gh
   ```powershell
   gh auth login
   ```

3) Ensure this local folder is a git repo with remote origin set. If not, initialize and create remote:
   ```powershell
   git init
   git add .
   git commit -m "chore: initial project files"
   # Create a GitHub repo using gh (replace with your repo name)
   gh repo create your-username/RoboMill --public --source=. --remote=origin --push
   ```

4) Edit the script
   - Open `github\create_github_issues.ps1` and set the `$Repo` parameter to your GitHub repo in the form `owner/repo` (e.g. `justin/RoboMill`).

5) Run the script from repository root (PowerShell):
   ```powershell
   .\github\create_github_issues.ps1 -Repo "your-username/RoboMill"
   ```

6) Verify on GitHub
   - Open your repo and check Issues and Projects. Move issues into project columns as desired.

Notes:
- If you prefer not to use the CLI, I can instead create a CSV/Markdown file of issues for manual import.
- I left labels and project creation generic; you can customize label colors and project column names on GitHub.
