




/****** Object:  Stored Procedure dbo.proBackupInfoDateTime    Script Date: 11/05/2001 9:56:19 AM ******/


/****** Object:  Stored Procedure dbo.proBackupInfoDateTime    Script Date: 23/04/2001 3:33:18 PM ******/

/****** Object:  Stored Procedure dbo.proBackupInfoDateTime    Script Date: 19/04/2001 9:14:45 PM ******/

/****** Object:  Stored Procedure dbo.proBackupInfoDateTime    Script Date: 17/04/2001 1:38:04 PM ******/

/****** Object:  Stored Procedure dbo.proBackupInfoDateTime    Script Date: 3/20/01 2:28:36 PM ******/

CREATE PROCEDURE proBackupInfoDateTime
@m_DatabaseName varchar(255)
AS
SELECT MAX(backup_start_date) AS backup_start_date , 
MAX(backup_finish_date) AS backup_finish_date 
FROM msdb.dbo.backupset
WHERE database_name = @m_DatabaseName


