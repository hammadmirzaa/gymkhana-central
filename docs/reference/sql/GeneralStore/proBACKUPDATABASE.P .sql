



/****** Object:  Stored Procedure dbo.proBACKUPDATABASE    Script Date: 11/05/2001 9:56:19 AM ******/


/****** Object:  Stored Procedure dbo.proBACKUPDATABASE    Script Date: 23/04/2001 3:33:18 PM ******/

/****** Object:  Stored Procedure dbo.proBACKUPDATABASE    Script Date: 19/04/2001 9:14:44 PM ******/

/****** Object:  Stored Procedure dbo.proBACKUPDATABASE    Script Date: 17/04/2001 1:38:04 PM ******/

/****** Object:  Stored Procedure dbo.proBACKUPDATABASE    Script Date: 3/20/01 2:28:36 PM ******/

CREATE PROCEDURE proBACKUPDATABASE 
@m_DatabaseName  Varchar(255),
@m_BackupPath    Varchar(255),
@m_DeviceName      Varchar(255)
AS
IF (SELECT name FROM master.dbo.sysdevices WHERE name = @m_DeviceName) = @m_DeviceName
 BEGIN
  EXEC master.dbo.sp_dropdevice @m_DeviceName
 END
EXEC master.dbo.sp_addumpdevice 'disk', @m_DeviceName,  @m_BackupPath
BACKUP DATABASE @m_DatabaseName To @m_DeviceName WITH INIT

