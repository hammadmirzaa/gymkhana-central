CREATE VIEW vwOpenStock AS
SELECT     itemcode, SUM(Oqty) + SUM(recqty) - SUM(recrtnqty) - SUM(issqty) + SUM(issrtnqty) AS bal
FROM         dbo.vwOStock
GROUP BY itemcode

