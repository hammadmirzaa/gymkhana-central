create view vwStock4 as
SELECT     itemCode,sum(Opening)  AS Opening, sum(PurQty) AS PurQty, sum(PurAmount) AS PurAmount,sum(PRtnQty) as PRtnQty,sum(PrtnAmt) as PrtnAmt,sum(issQty) as issQty,sum(issAmt) as issAmt,sum(irtnQty) as irtnQty,sum(irtnamt) as irtnamt
FROM         vwstock3
group by itemcode
