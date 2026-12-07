# Contributing to ZestOrder

Thanks for helping. ZestOrder is built by one person, in the open, and every good contribution ships.

## Ways to help

- **Code:** pick something from the [roadmap](docs/ROADMAP.md) or an open issue, or suggest an improvement.
- **A menu that doesn't import well:** the most useful test case there is. Open an issue with the menu (a photo or PDF, if you're allowed to share it) and what went wrong.
- **Testing at a real party:** use ZestOrder for an event and report what slowed you or your guests down.
- **Translations:** a German version of the app and the website is on the roadmap.

## Making a change

1. Open an issue first for anything bigger than a small fix, so we can agree on the approach.
2. Set up the app locally: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the pieces fit together.
3. Work on a branch. Keep each pull request to one change.
4. Before opening the pull request:
   - `npm run lint`, `npx tsc --noEmit` and `npm run build` pass;
   - you clicked through the change in a browser, on a phone-sized window too;
   - a database change comes with its migration (`npx prisma migrate dev --name <change>`).
5. In the pull request, say what changed and why, with a screenshot for anything visible.

## Style

- Words in the interface say what happens, in plain language a host understands at a glance. No jargon in buttons or messages.
- Errors tell people what to do next ("Upload fewer pages at a time"), not just what failed.
- Match the existing look: the colours, spacing and components in `src/components/ui` and `src/app/globals.css`.

## Security

If you find a security problem, please don't open a public issue. Contact the maintainer privately through the [contact page](https://zestorder.bhimesh.de/contact) instead.
