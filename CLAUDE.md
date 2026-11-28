# Rules

@AGENTS.md

## Ask before deciding

Before making any architecture or design decision (anything that changes behavior, compatibility, scope, dependencies, or trade-offs), **ask the user first and wait for an answer**. Do not pick an option on your own, and do not "fix" or revert a previous decision without being asked. Present the options briefly and stop.

Examples of what NOT to do:

1. Asked to make the APK smaller, Claude dropped 32-bit (armeabi-v7a) support without asking. Correct: ask "Drop 32-bit support (smaller APK, old phones unsupported) or keep it?" before doing it.
2. After the user complained about (1), Claude restored 32-bit support on its own without being told to. Correct: apologize, list the options, and wait for the user to choose.
