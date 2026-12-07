CREATE VIEW dbo.vwEventRec1
AS
SELECT     MAX(dbo.vwEventRec.RecNo) AS recno, dbo.vwEventRec.EventNo, SUM(dbo.vwEventRec.Sale) AS Sale, SUM(dbo.vwEventRec.Amount) AS Amount, 
                      MAX(dbo.vwEventRec.Ctype) AS Ctype, MAX(dbo.vwEventRec.Remarks) AS Remarks, MAX(dbo.vwEventRec.Type) AS Type, 
                      MAX(ISNULL(dbo.vwEventRec2.Advance, 0)) AS Advance, SUM(dbo.vwEventRec.Discount) AS Discount, SUM(dbo.vwEventRec.Tax) AS Tax
FROM         dbo.vwEventRec LEFT OUTER JOIN
                      dbo.vwEventRec2 ON dbo.vwEventRec.EventNo = dbo.vwEventRec2.EventNo
GROUP BY dbo.vwEventRec.EventNo
