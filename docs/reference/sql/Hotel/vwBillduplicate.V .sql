CREATE VIEW dbo.vwBillduplicate
AS
SELECT        bm.BillID, SUM(bd.Amount) - MAX(bm.Total) AS Difference, bm.ResID
FROM            dbo.BillDetail AS bd INNER JOIN
                         dbo.BillMain AS bm ON bd.BillID = bm.BillID AND bd.ResID = bm.ResID
WHERE        (bm.CDate BETWEEN '2026-07-01' AND '2026-07-31')
GROUP BY bm.BillID, bm.ResID
HAVING        (SUM(bd.Amount) - MAX(bm.Total) <> 0)
