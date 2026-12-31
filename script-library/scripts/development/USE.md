Scripts that change ABAP objects: create, write, check, activate and test, each step through the
tools of this server, stopping at the first failed step.

## create-check-variant

Answers: a new ATC check variant of your own, with chosen checks or with those of an existing
variant, activated and ready for an ATC run to name. Call it first with `write` left out and show
the plan: which checks it gets and what is left out of a copy. With `write: true` it creates the
variant. A variant in use stays as it is: a name that exists is refused.

## activate-inactive-parts

Answers: one object made active as a whole — a class with its methods and local includes, a function
group with its modules, either with its text elements — in one activation, and what of it stays
inactive. Use it when an object was changed in several parts, before an ATC run, which checks the
active version.
