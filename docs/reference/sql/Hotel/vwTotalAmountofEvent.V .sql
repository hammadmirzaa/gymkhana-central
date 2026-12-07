CREATE VIEW dbo.vwTotalAmountofEvent
AS
SELECT     EventNo, SUM(Amount) AS Advance
FROM         dbo.EventRec
WHERE     (Type = 'Advance')
GROUP BY EventNo
