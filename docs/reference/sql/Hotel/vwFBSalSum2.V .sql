CREATE view vwFBSalSum2 as
SELECT     type AS des, SUM(Rent) AS Rent, SUM(fb) AS FB, SUM(Phone) AS Phone, SUM(Landry) AS Landry, SUM(Mini) AS Mini, SUM(Sundry) AS Sundry, 
                      SUM(Extra) AS Extra,sum(bedtax) as BedTax,sum(cafe)as Cafe,sum(marala) as Marala,sum(pool) as Pool,sum(hall) as Hall, SUM(total) AS Total, SUM(bf) AS bf, SUM(gtotal) AS gtotal, SUM(discount) AS discount, SUM(Payment) AS payment, 0 AS pl, 
                      ' ' AS remarks,sum(saletax) as SaleTax
FROM         vwFBSalSum1
GROUP BY type
UNION ALL
SELECT     DES, 0 AS rent, isnull(fb,0) AS FB, isnull(phone,0) AS phone, 0 AS Landry, 0 AS Mini, 0 AS Sundry, 0 AS Extra,0 as BedTax,isnull(cafe,0) as Cafe,isnull(marala,0) as Marala,0 as Pool,0 as Hall, 0 AS Total, 0 AS bf, 0 AS gtotal, 0 AS discount, 
                      isnull(payment,0) AS payment, pl AS pl, remarks,isnull(saletax,0) as SaleTax
FROM         vwFBSalSum

