CREATE VIEW dbo.vwBanqFinal
AS
SELECT     dbo.VWTODAYFUNCTION.EventNo, dbo.VWTODAYFUNCTION.Grand, ISNULL(dbo.vwEventCredit.AMOUNT, 0) AS Rec, 
                      dbo.VWTODAYFUNCTION.Grand - ISNULL(dbo.vwEventCredit.AMOUNT, 0) AS Credit
FROM         dbo.vwEventCredit RIGHT OUTER JOIN
                      dbo.VWTODAYFUNCTION ON dbo.vwEventCredit.EventNo = dbo.VWTODAYFUNCTION.EventNo
