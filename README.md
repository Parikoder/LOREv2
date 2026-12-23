# LORE MANAGER — பள்ளிகளின் கதை

> We all leave school one day. The stories shouldn't.

A register of school lores and stories, preserved by the people who lived them.
No login: enter a name, or stay anonymous. Post a lore with a subject, the full
story, the date it happened (if known), and audio/photo attachments. Anyone can
comment on any lore — corrections and additions from witnesses upgrade the story.

## Run / deploy

Single self-contained `index.html`, no build step.

- **GitHub:** create a repo (e.g. `Lore-Manager`), upload `index.html` + this README.
- **Vercel:** Add New → Project → import that repo → Framework Preset: Other →
  Deploy. No build command, no output directory change.

## Shared backend (v2)

Lore/comment text lives in Firebase Firestore (project `loreparikshith`,
collections `lores` + `lores/{id}/comments`); audio/photo attachments live in
Supabase Storage (public bucket `lore-files`). The page talks to both over
plain REST with public web keys only — security is enforced by Firestore
rules (anyone reads/creates, nobody edits/deletes) and Supabase storage
policies (anonymous upload + public read, no overwrite/delete).

If the shared register is unreachable (rules/bucket not set up yet, or
offline), the app degrades gracefully: starter lores still show, and new
posts/comments save in the visitor's own browser with a clear toast saying so.

## Design

Paper school register: warm cream stock, ink, gold, crest seal (open book, atom
as the O in LORE, Srirangam, பள்ளிகளின் கதை ribbon). Built with apple-design,
design-taste-frontend, hallmark, paper-portfolio and antialgorithm.
