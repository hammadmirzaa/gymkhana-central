




/****** Object:  Stored Procedure dbo.proBackupInfo    Script Date: 11/05/2001 9:56:19 AM ******/


/****** Object:  Stored Procedure dbo.proBackupInfo    Script Date: 23/04/2001 3:33:18 PM ******/

/****** Object:  Stored Procedure dbo.proBackupInfo    Script Date: 19/04/2001 9:14:45 PM ******/

/****** Object:  Stored Procedure dbo.proBackupInfo    Script Date: 17/04/2001 1:38:04 PM ******/

/****** Object:  Stored Procedure dbo.proBackupInfo    Script Date: 3/20/01 2:28:36 PM ******/

CREATE PROCEDURE proBackupInfo 
@m_DeviceName Varchar(255)
AS
SELECT * FROM master.dbo.sysdevices
WHERE name = @m_DeviceName


