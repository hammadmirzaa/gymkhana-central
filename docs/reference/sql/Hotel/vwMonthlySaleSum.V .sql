CREATE view vwMonthlySaleSum as 
(
	select cdate, sum(fb) as FB,sum(rooms)as Rooms, sum(extra) as Extra,sum(amount)as amount,sum(GTotal) as GTotal,sum(discount)as Discount
from vwmnsalsum group by cdate
)

