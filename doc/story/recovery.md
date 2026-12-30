[Documentation](../README.md) / The story

# 5. When it breaks

On Thursday something else goes out: a faster product list. Every test is green, Ada approves, and the new API starts and falls over.
A setting that every test machine has is missing in production.

This is the moment a factory is built for. No one is watching, and nothing has to be decided in a hurry.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef bad fill:#ffd1d1,stroke:#c0392b,color:#3a0d0d

  Watch["No answer"]:::bad --> Back["Everything<br/>goes back"]:::machine --> Lock["Releases<br/>locked"]:::machine --> Revert["Revert<br/>waits"]:::machine --> Ada(["Ada<br/>decides"]):::person --> Gate["Same<br/>gate"]:::machine
```

**All of it goes back, not only the part that failed.** The new app might already call what only the new API could answer.

**The lock keeps the next one from piling on.** An issue with the label `release-lock` stops further releases of the same units. The
rest of the product can still be released.

**The way out is an ordinary pull request.** Merge the revert that is waiting, or bring a fix that says `Closes #` and the number of the
lock. Ben adds the setting, the fix goes through the same five steps, and the faster list is live before the weekend.

**The factory learns from it.** After the revert is merged, an agent asks which test or rule would have caught this, and proposes it in a pull request of its own.

> [!WARNING]
> A rollback puts the previous version back. It does not undo a database migration. That is why a migration has to work with
> the version before it, too.

Is something broken right now? Go to [Production is down now](../guide/troubleshooting.md#production-is-down-now).

---

[Previous: 4. It goes out](release.md) · [All documents](../README.md) · [Next: The whole picture](whole-picture.md)
