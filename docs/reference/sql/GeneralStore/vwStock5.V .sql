create view vwStock5 as
SELECT     itemCode, Oqty AS Opening, 0 AS PurQty, 0 AS PRtnQty, 0 AS issQty, 0 AS irtnQty
FROM         Item
UNION ALL
SELECT     dbo.PurDetail.itemCode, 0 AS Opening, sum(dbo.PurDetail.Qty) AS PurQty , 0 AS PRtnQty, 0 AS issQty, 0 AS irtnQty
FROM         dbo.PurDetail INNER JOIN
                      dbo.PurMain ON dbo.PurDetail.PurId = dbo.PurMain.Purid
group by itemcode
UNION ALL
SELECT     itemCode, 0 AS Opening, 0 AS PurQty, sum(qty) AS PRtnQty, 0 AS issQty, 0 AS irtnQty
FROM         dbo.PrtnDetail INNER JOIN
                      dbo.PrtnMain ON dbo.PrtnDetail.PrtnId = dbo.PrtnMain.Prtnid
group by itemcode
UNION ALL
SELECT     itemCode, 0 AS Opening, 0 AS PurQty,0 AS PRtnQty,  sum(qty) AS issQty, 0 AS irtnQty
FROM         dbo.salDetail INNER JOIN
                    dbo.salMain ON dbo.salDetail.salno = dbo.salMain.salno
group by itemcode
UNION ALL
SELECT     itemCode, 0 AS Opening, 0 AS PurQty,0 AS PRtnQty,  0 AS issQty, sum(qty) AS irtnQty

FROM         dbo.srtnDetail INNER JOIN
                      dbo.srtnMain ON dbo.srtnDetail.srtnno = dbo.srtnMain.srtnno
group by itemcode
