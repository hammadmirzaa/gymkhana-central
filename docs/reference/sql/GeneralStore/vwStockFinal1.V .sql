create view vwStockFinal1 as
SELECT     itemCode, sum(Opening) + sum(PurQty)- sum(PRtnQty)- sum(issQty)+ sum(irtnQty) as Bal
FROM         vwstockfinal
group by itemcode


