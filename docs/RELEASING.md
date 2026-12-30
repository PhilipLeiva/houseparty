# Releasing

A release is a version tag on `master` with a GitHub release page whose text is that version's section of [CHANGELOG.md](../CHANGELOG.md). It is source only: no image or program is attached (see [POSITIONING.md](POSITIONING.md)).

Publishing is done by hand from the maintainer's machine. CI has a read-only token and `tests/distribution.test.ts` keeps it that way, so no workflow creates releases.

## While working

Add each change under `## [Unreleased]` in the same commit as the change, under the one heading that fits: `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed` or `Security`. Add the heading if it is missing, but never a second one (a test checks). Write for someone who runs the app. Anything they must do when updating goes in a `**Before you update:**` paragraph at the top of the section.

## Making a release

1. In `CHANGELOG.md`, rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD` and put a new, empty `## [Unreleased]` above it. Read the section through: drop entries about things that changed again before anyone had them. Add a short `### Highlights` list above the other headings.
2. Set the version: `npm version X.Y.Z --no-git-tag-version`. The browser extension has its own version in `extension/manifest.json`.
3. Run `npm test` (it fails if the new version has no notes), commit both files and push. Wait for CI to pass.
4. Tag and push the tag:

   ```powershell
   git tag -a vX.Y.Z -m "X.Y.Z"
   git push origin vX.Y.Z
   ```

5. Write the notes to a file and publish the release with it:

   ```powershell
   npm run release:notes -- X.Y.Z release-notes.md
   gh release create vX.Y.Z --verify-tag --title "X.Y.Z" --notes-file release-notes.md
   Remove-Item release-notes.md
   ```

To correct the text of a published release, fix `CHANGELOG.md`, write the file again and run `gh release edit vX.Y.Z --notes-file release-notes.md`.

`v0.2.0` has a tag but no release page.
