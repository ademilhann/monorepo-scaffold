[Documentation](../README.md) / The story

# 4. It goes out

Ada reads the summary on her phone, between two meetings. The assumption about the browser is right, the risk is low, no test was
touched. She presses **Approve** and puts the phone away.

```mermaid
flowchart LR
  classDef person fill:#ffd866,stroke:#a67c00,color:#1f1a00
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17
  classDef bad fill:#ffd1d1,stroke:#c0392b,color:#3a0d0d

  Ada(["Approve"]):::person --> Gate{"Gate"}:::machine --> Apis["APIs"]:::machine --> Apps["Apps"]:::machine --> Watch{"Healthy?"}:::machine
  Gate -- "a doubt" --> No["Refused"]:::bad
  Watch -- "yes" --> Live["Live"]:::good
  Watch -- "no" --> Back["Goes back"]:::bad
```

**The gate trusts nothing.** It checks again that the approval is from the right person and for the last commit, that the checks are
green and the manual steps ticked, and that no earlier release is still broken. When in doubt it refuses, and says why in a comment.

**The release goes in waves.** The APIs are replaced first, because the apps call them. Each unit gets its own version,
changelog and image, and the image is scanned before anything runs it. When an API fails, no app is touched.

**Phones are different.** A web page changes for everybody at once, an app on a phone does not. So a mobile update reaches a tenth of the
devices first and everybody after the watch. When the native part changed, a store build is made instead.

**Then it looks.** Every address is asked several times. Whatever was down before the release is not blamed on it.

A little later there is a comment under the pull request: released, with the version of each unit. Ada reads it at lunch.

> [!TIP]
> GitHub does not let you approve your own pull request. Press **Merge** instead: the same gate and the same release run.

[Release](../guide/release.md) has the exact rules for units and versions, and the way to do it by hand.

---

[Previous: 3. Machines check it](checks.md) · [All documents](../README.md) · [Next: 5. When it breaks](recovery.md)
