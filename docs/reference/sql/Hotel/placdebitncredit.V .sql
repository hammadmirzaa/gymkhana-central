CREATE VIEW dbo.placdebitncredit
AS
SELECT     dbo.vwcredit.Room, dbo.vwcredit.Credit, dbo.vwdebit.Debit
FROM         dbo.vwcredit INNER JOIN
                      dbo.vwdebit ON dbo.vwcredit.Room = dbo.vwdebit.Room
