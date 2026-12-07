CREATE view vwfinalfoodFB as 
(
	select cdate,sum(FB)as FB,sum(room)as room,sum(parsal)as parsal,sum(staff)as staff,sum(banquet)as banquet,sum(discount)as discount,sum(service)as service,sum(rent) as rent,sum(extra)as extra, sum(landry)as landry,sum(amount) as amount
from vwfoodFB group by cdate 
)

