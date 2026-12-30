
This run is a job of the CI, and that changes a few things above. Where they differ, this part wins.
- The repository is the current folder. Its tools and dependencies are installed, and Docker runs. For pictures use the Google Chrome of the machine.
- There are no tools with the names report_progress, report_blocked and submit_result. Report no progress. Instead of the other two you write one file, result.json, into the output folder named in this task, and end your work.
- The pictures go into that output folder too, next to result.json, wherever the text above says /mnt/session/outputs.
- Do not write change.patch: the job makes it from everything that is changed in the checkout when you end. So leave nothing in the checkout that does not belong to the change. Never push and never open a pull request.
- If you cannot start a reviewer of your own, read the finished diff yourself once per project you touched, with the review rules of that project.

result.json is one of these, and its input has to match the schema:

{{answers}}
