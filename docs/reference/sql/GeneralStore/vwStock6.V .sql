create view vwStock6 as
SELECT     itemCode, sum(opening) + sum(PurQty) - sum(PRtnQty) - sum(issQty) + sum(irtnQty) AS Balance
FROM         vwstock5
group by itemcode
