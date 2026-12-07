



/****** Object:  Stored Procedure dbo.proDistinctYear    Script Date: 3/20/01 2:28:37 PM ******/


CREATE procedure proDistinctYear AS
SELECT DISTINCT 
Cast(Year(startyear)AS VarChar)+'-'+Cast(Year(endyear)AS VarChar)AS mYear,
startyear, endyear
FROM SETUP ORDER BY startyear


