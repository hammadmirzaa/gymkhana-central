
CREATE PROCEDURE [dbo].[sp_HeadWiseStock]
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    -- Step 1: Calculate stock per item
    WITH StockCalc AS (
        SELECT i.Itemcode,
               h.Name AS Head,
               -- Opening
               ISNULL(i.Oqty, 0) +
               -- Purchases
               (SELECT ISNULL(SUM(pd.Qty), 0) FROM PurDetail pd INNER JOIN PurMain pm ON pd.PurId = pm.Purid WHERE pd.ItemCode = i.Itemcode AND pm.CDate >= @FromDate AND pm.CDate <= @ToDate) -
               -- Purchase Returns
               (SELECT ISNULL(SUM(prd.Qty), 0) FROM PrtnDetail prd INNER JOIN PrtnMain prm ON prd.PrtnId = prm.Prtnid WHERE prd.ItemCode = i.Itemcode AND prm.CDate >= @FromDate AND prm.CDate <= @ToDate) -
               -- Issuance
               (SELECT ISNULL(SUM(sd.Qty), 0) FROM SalDetail sd INNER JOIN SalMain sm ON sd.SalNo = sm.SalNo WHERE sd.ItemCode = i.Itemcode AND sm.TDate >= @FromDate AND sm.TDate <= @ToDate) +
               -- Issuance Returns
               (SELECT ISNULL(SUM(srtd.Qty), 0) FROM SrtnDetail srtd INNER JOIN SrtnMain srtm ON srtd.SrtnNo = srtm.SrtnNo WHERE srtd.ItemCode = i.Itemcode AND srtm.TDate >= @FromDate AND srtm.TDate <= @ToDate)
               AS StockQty,
               ISNULL(i.Sprice, 0) AS ItemPrice
        FROM Item i
        LEFT JOIN MainHead h ON i.HeadId = h.HeadId
    )
    -- Step 2: Group by Head
    SELECT
        Head,
        SUM(StockQty) AS Quantity,
        SUM(StockQty * ItemPrice) AS Amount
    FROM StockCalc
    GROUP BY Head
    ORDER BY Head
END