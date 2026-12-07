CREATE view vwFinalMonthlySaleSum1 as
(
	select tdate, sum(Development) as Development, sum(Dara) as Dara, sum(FB) as FB, sum(Hotel) as Hotel from  vwMonthlySaleSum1
group by tDate
)
