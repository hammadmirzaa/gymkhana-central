CREATE VIEW dbo.vwEventAdv
AS
SELECT     EventNo, SUM(Amount) AS Amount
FROM         dbo.EventRec
GROUP BY EventNo
