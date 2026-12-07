CREATE view vwSumPLAC as
(
	select tDate,sum(FBSale)as FBSale,sum(FBExp) as FBExp,sum(Operational)as Operational from vwPLAC group by tDate
)
