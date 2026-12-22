USE ReportFix;
GO
SET NOCOUNT ON;

SELECT t.name AS table_name,
       (SELECT COUNT(*) FROM sys.columns c WHERE c.object_id = t.object_id) AS total_columns,
       (SELECT SUM(p.rows) FROM sys.partitions p WHERE p.object_id = t.object_id AND p.index_id IN (0, 1)) AS total_rows
  FROM sys.tables t
 WHERE t.name <> 'sysdiagrams'
 ORDER BY t.name;

SELECT OBJECT_NAME(k.parent_object_id) AS child_table,
       COL_NAME(k.parent_object_id, k.parent_column_id) AS child_column,
       OBJECT_NAME(k.referenced_object_id) AS parent_table,
       COL_NAME(k.referenced_object_id, k.referenced_column_id) AS parent_column
  FROM sys.foreign_key_columns k
 ORDER BY child_table, child_column;

SELECT * FROM departments;
SELECT * FROM priority_levels;
SELECT * FROM issue_types;
SELECT * FROM issue_statuses;
SELECT * FROM status_transitions;

SELECT * FROM users;
SELECT * FROM places;
SELECT * FROM issues;

SELECT * FROM reports;
SELECT * FROM memberships;
SELECT * FROM votes;
SELECT * FROM notes;

SELECT * FROM trust_ledger;
SELECT * FROM audit_log;
SELECT * FROM flags;
SELECT * FROM confidential_reveals;
