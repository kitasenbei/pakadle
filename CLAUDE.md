# Working on Pakadle Management

## Map how a feature meshes with the others before building it

Features here share state: participants (registered, pending, placed, still playing), the registration limit, bracket byes and progression, hand-made edits, and late joiners. Each one built alone has broken another.

Before writing code for a feature or a change:

1. Find the data it reads or writes and every feature that touches that data, including ones you didn't write.
2. Write down how each of them should behave together, and share that map with the plan.
3. Enforce rules in the service layer that every route passes through, never at a single entry point such as one link or one button.
4. Test the rule as an invariant over random sequences of every operation that reaches it (see `backend/tests/bracketInvariant.test.ts` and `backend/tests/invariant.test.ts`). A test that follows one path doesn't show the rule holds. Add each new way in to those sequences.

## Checks

`npm run typecheck`, `npm run lint`, `npm run format:check`, `npx knip`, `npm test`, and `npx playwright test` for e2e.
