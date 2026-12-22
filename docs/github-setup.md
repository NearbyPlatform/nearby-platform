# GitHub repository and organization setup

Repository: https://github.com/NearbyPlatform/nearby-platform

## In version control

- main: initial foundation; future changes via focused branches and pull requests.
- Foundation CI workflow: read-only permissions, pinned official actions, npm lockfile, syntax and domain/API checks.
- Dependabot updates, issue and pull request templates, CONTRIBUTING and SECURITY.
- .gitignore includes local environment files and common private signing materials.

## Owner-side settings to verify

The connected repository tools do not expose organization security/billing settings or repository ruleset writes; these are not claimed as enabled.

- Verify Nearby organization ownership and recovery contacts; set two-factor authentication and add a second authorized company-controlled owner when appropriate.
- In repository Settings → Rules / Rulesets, protect main: require pull requests, review when a second reviewer exists, and the Verify foundation check once GitHub recognizes it. Block force pushes/deletions; adjust rules to available plan and avoid locking out the organization.
- Enable Actions for this private repository, with a read-only default workflow token. Only permit vetted actions. Do not allow untrusted pull requests to use privileged secrets.
- Enable Dependabot alerts and available secret scanning/push protection; confirm private-repository plan support before purchasing anything.
- Use separate GitHub Environments for demo, staging and production when deployment is added. Gate production with approvals if supported. No deployment or billing changes in this commit.
- Add named team accounts and least-privilege access, never personal shared credentials.
- Store credentials solely in GitHub Actions secrets or the appropriate host's secret store after environment ownership is verified.

A private repo may have plan-dependent protection or security features. Do not upgrade without owner approval.
