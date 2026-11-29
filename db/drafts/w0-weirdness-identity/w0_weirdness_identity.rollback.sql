-- Rollback of the Weirdness v0 identity draft. analysis_identities rejects UPDATE and DELETE (0016 trigger): on the disposable
-- databases this draft is applied to, drop the database. There is nothing else to undo.
SELECT 1;
