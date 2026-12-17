# Foreground position sharing

A staff member with position.share selects an active incident, requests a
single device fix and checks its age and reported accuracy before sending.
The screen rejects new measurements older than five minutes. The server
authorizes incident participation on every submission.

INC-23 uses a one-fix batch in the field lane. Unconfirmed deliveries retain
their original timestamp, body and idempotency key. A retry requires the
same actor, incident, foreground permission and another explicit action.
The SOS lane remains independent. Leaving the screen or foreground aborts
an in-flight send. There is no background task or continuous watcher.

The incident panel uses INC-24 and INC-25 separately. The published preset
does not include a positions map layer.

A pending row takes priority over review entries. The confirmed retry carries
the displayed local command ID. It cannot substitute another command, even
when the queue changes during confirmation. Deleting a reviewed item requires
confirmation and checks the actor, incident, operation and terminal state.
