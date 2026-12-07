CREATE view vwFBSalSum1 as
SELECT     SUM(Rent) AS Rent, SUM(Meal) AS FB, SUM(Phone) AS Phone, SUM(Landry) AS Landry, SUM(Mini) AS Mini, SUM(Sundry) AS Sundry, SUM(Extra) 
                      AS Extra,sum(bedtax) as BedTax,sum(cafe)as Cafe,sum(marala) as Marala,sum(pool) as Pool,sum(hall) as Hall, 0 AS Total, 0 AS bf, 0 AS gtotal, 0 AS discount, 0 AS payment, type,0 as SaleTax
FROM         RoomDayTot
GROUP BY type
UNION ALL
SELECT     0 AS Rent, 0 AS FB, 0 AS Phone, 0 AS Landry, 0 AS Mini, 0 AS Sundry, 0 AS Extra,0 as BedTax,0 as Cafe,0 as Marala,0 as Pool,0 as Hall, SUM(ttotal) AS Total, SUM(ptotal) - SUM(padvance) AS bf, SUM(ttotal) 
                      + SUM(ptotal) - SUM(padvance) AS gtotal, SUM(discount) AS discount, SUM(tadvance) AS payment, type,0 as SaleTax
FROM         vwchkoutfinal
GROUP BY type
